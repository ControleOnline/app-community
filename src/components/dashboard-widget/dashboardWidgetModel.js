/*
 * Dashboard ↔ widget catalog rules shared by the Gestor home and the widget configuration
 * (app-community#2253). The card list itself comes from the API (`/report/dashboard/cards`);
 * nothing here lists cards. CommonJS so node:test can check it without a bundler.
 */
const PERIODS = ['today', 'week', 'all'];
const MAX_WIDGET_CARDS = 4;
const CONFIG_VERSION = 2;

const asArray = value => (Array.isArray(value) ? value : []);
const memberOf = response => asArray(response?.member ?? response?.['hydra:member']);

// A card is shown only when the user's runtime menu has its route, like the home cards today.
const visibleCards = (cards, routeNames) => {
  const allowed = new Set(asArray(routeNames));
  return asArray(cards)
    .filter(card => card && card.id && (!card.permission || allowed.has(card.permission)))
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));
};

const widgetCards = (cards, routeNames) =>
  visibleCards(cards, routeNames).filter(card => asArray(card.widgetSizes).length > 0);

const indexValues = response => {
  const values = {};
  for (const item of memberOf(response)) {
    if (item?.id) values[item.id] = item;
  }
  return values;
};

const summaryParams = ({companyId, period, cardIds, timezone}) => {
  const params = {
    companyId: Number(companyId),
    period: PERIODS.includes(period) ? period : 'today',
    cards: asArray(cardIds).filter(Boolean).join(','),
  };
  if (timezone) params.timezone = timezone;
  return params;
};

const deviceTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch (_) {
    return '';
  }
};

// Same text as Formatter.formatMoney / toLocaleString('pt-BR') used by the home cards.
const formatValue = (value, format) => {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (format === 'text' || !Number.isFinite(number)) return String(value);
  if (format === 'money') {
    return `R$ ${number.toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
  }
  if (format === 'percent') return `${number.toLocaleString('pt-BR', {maximumFractionDigits: 1})}%`;
  return number.toLocaleString('pt-BR', {maximumFractionDigits: 0});
};

/** Error with a code that the page turns into a translated text (dashboardWidgetTexts). */
const configError = code => Object.assign(new Error(code), {code});

/**
 * Widget configuration saved per appWidgetId. Only cards still offered by the catalog are kept,
 * so a removed card disappears from the options; the native widget shows a removed card that was
 * already saved as unavailable until the user reconfigures it. The first card is the highlight of the
 * widget (chart + variation). `titleOf` gives the translated title the native widget shows.
 */
const buildWidgetConfig = ({cards, selectedIds, period, companyMode, company, periodLabel, accentColor, titleOf}) => {
  const byId = new Map(asArray(cards).map(card => [card.id, card]));
  const chosen = asArray(selectedIds).filter(id => byId.has(id)).slice(0, MAX_WIDGET_CARDS);
  if (!chosen.length) throw configError('pick_card');
  const followCurrent = companyMode !== 'fixed';
  if (!followCurrent && !company?.id) throw configError('pick_company');
  const title = card => {
    const translated = typeof titleOf === 'function' ? titleOf(card) : '';
    return String(translated || card.title || card.id);
  };
  return {
    version: CONFIG_VERSION,
    companyMode: followCurrent ? 'current' : 'fixed',
    companyId: followCurrent ? null : Number(company.id),
    companyLabel: followCurrent ? '' : String(company.alias || company.name || ''),
    period: PERIODS.includes(period) ? period : 'today',
    periodLabel: String(periodLabel || ''),
    accentColor: /^#[0-9a-f]{6}$/i.test(String(accentColor || '')) ? accentColor : '',
    cards: chosen.map(id => {
      const card = byId.get(id);
      return {id, title: title(card), format: String(card.format || 'integer'), route: String(card.route || '')};
    }),
  };
};

const parseWidgetConfig = raw => {
  if (!raw) return null;
  try {
    const config = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return config && Array.isArray(config.cards) ? config : null;
  } catch (_) {
    return null;
  }
};

// The translator answers a missing row with the humanized key ("closed_sales_by_order_date" ->
// "Closed sales by order date") and may even persist that text as the row. Either way it is the key,
// not a translation, so the pt-BR text the catalog sends wins (app-community#2253, Design/UX).
const normalizeKey = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const catalogText = (t, translationKey, fallback) => {
  const {store, type, key} = translationKey || {};
  const value = store && type && key && typeof t === 'function' ? t(store, type, key) : '';
  const translated = typeof value === 'string' && value.trim() && normalizeKey(value) !== normalizeKey(key);
  return translated ? value : fallback || (typeof value === 'string' ? value : '') || '';
};

module.exports = {
  catalogText,
  PERIODS,
  MAX_WIDGET_CARDS,
  visibleCards,
  widgetCards,
  indexValues,
  memberOf,
  summaryParams,
  deviceTimezone,
  formatValue,
  buildWidgetConfig,
  parseWidgetConfig,
};
